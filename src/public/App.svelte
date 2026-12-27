<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { loadSurveyDataset, loadSurveyPoints, checkPointsVersion } from './data/load';
  import { loadProgress, type ProgressFeed } from './data/progress';
  import { createSurveyState, type SurveyState } from './state/survey.svelte';
  import type { SurveyMapAdapter } from './map/create-map';
  import Sidebar from './components/Sidebar.svelte';
  import MapView from './components/MapView.svelte';
  import LayerPanel from './components/LayerPanel.svelte';
  import MobileHints from './components/MobileHints.svelte';
  import Legend from './components/Legend.svelte';
  import Icon from './components/Icon.svelte';
  import { lambang, lambangSrcset } from './assets/lambang';
  import { createLocator } from './state/locate.svelte';
  import { createConnection } from './state/connection.svelte';
  import ConnectionStatus from './components/ConnectionStatus.svelte';
  import YearRail from './components/YearRail.svelte';
  import { DEFAULT_YEAR } from '../shared/survey/years';
  import { linkedNomor, linkedReport } from '../shared/survey/report';
  import { recallOpenDetail, rememberOpenDetail } from './state/detail-memory';
  import { recallWorkMemory, rememberLastReport } from './state/work-memory';
  let model = $state.raw<SurveyState | null>(null), adapter = $state.raw<SurveyMapAdapter | null>(null), error = $state('');
  let controller: AbortController | null = null, disposed = false;
  const locator = createLocator(), connection = createConnection();
  let fitFrame = 0;
  let fitTimer: ReturnType<typeof setTimeout> | undefined, appliedFit = -1;
  // When the points last came from the network rather than the service worker's stored copy.
  let freshAt = 0, lastCheckAt = 0, progressAt = 0, checking = false, refreshing = $state(false), refreshingProgress = false;
  // Only a phone or tablet gets its detail back: a desktop keeps its tab, so a reload there starts from the
  // province view, even in a narrowed window. Asked once here, because the same query measured false on a
  // touch device while the page was unloading, which is exactly when the detail is saved or cleared.
  const touchDevice = matchMedia('(pointer: coarse)').matches;
  // Opens the point esdm.cloud/lapangan linked to, once: the parameter leaves the address so a reload
  // or a shared link afterwards resumes the reader's own view.
  function openLinkedPoint(state: SurveyState) {
    const nomor = linkedNomor(location.search);
    // No link names a point: a reader coming back to a discarded tab gets the detail they left open.
    if (!nomor) { const open = touchDevice ? recallOpenDetail() : null; if (open) state.openLinked(open); return; }
    const stage = linkedReport(location.search);
    if (state.openLinked(nomor) && stage) { state.markReported(nomor, stage); if (state.lastReport) rememberLastReport(state.lastReport); }
    const params = new URLSearchParams(location.search); params.delete('nomor'); params.delete('lapor'); params.delete('finishing');
    history.replaceState(history.state, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
  }
  function applyProgress(state: SurveyState, feed: ProgressFeed) {
    if (feed.finishing) state.finishing = feed.finishing;
    state.progress = feed.stages; state.pending = feed.pending; state.repairs = feed.repairs; state.today = feed.today; state.repairsToday = feed.repairsToday;
  }
  // A miss before any answer turns the progress view's skeleton into a short message; the state ignores
  // it once stages are shown, so a later miss keeps them.
  function settleProgress(state: SurveyState, feed: ProgressFeed | null) { progressAt = Date.now(); if (feed) applyProgress(state, feed); else state.progressFailed = true; }
  // The feed can answer a moment before the report a crew just sent is in it: ask a few more times, then
  // leave the card without its tick rather than claim a report esdm.cloud does not show.
  async function confirmReport(state: SurveyState, attempt: AbortController) {
    for (let tries = 3; tries > 0 && state.reportAwaited; tries--) {
      await new Promise(resolve => setTimeout(resolve, 3000));
      if (disposed || attempt.signal.aborted || model !== state || !state.reportAwaited) return;
      const feed = await loadProgress(attempt.signal, true);
      if (feed && !disposed && !attempt.signal.aborted && model === state) { progressAt = Date.now(); applyProgress(state, feed); }
    }
  }
  async function load() {
    controller?.abort(); const attempt = new AbortController(); controller = attempt;
    error = ''; model = null; progressAt = 0; refreshingProgress = true;
    // Build progress comes from esdm.cloud and never holds up the map; it lands on the pins when it arrives.
    const progress = loadProgress(attempt.signal, linkedReport(location.search) !== null || new URLSearchParams(location.search).has('finishing')).finally(() => { if (controller === attempt) refreshingProgress = false; });
    connection.loading(true);
    try { const dataset = await loadSurveyDataset(attempt.signal); if (!disposed && !attempt.signal.aborted) { if (!dataset.storedAt) freshAt = Date.now(); const state = createSurveyState(dataset, recallWorkMemory()); openLinkedPoint(state); model = state; void progress.then(value => { if (disposed || attempt.signal.aborted) return; settleProgress(state, value); void confirmReport(state, attempt); }); } }
    catch (problem) { if (!disposed && !attempt.signal.aborted) { error = problem instanceof Error ? problem.message : 'Data titik gagal dimuat.'; connection.suspect(); } }
    finally { if (controller === attempt) connection.loading(false); }
  }
  // Fetches again behind the map the reader is using: the list, search, open point and view stay put,
  // and only points that actually changed are swapped in. A failure leaves everything as it was.
  async function refresh(includeProgress = true) {
    const state = model, attempt = controller; if (!state || !attempt || refreshing) return;
    refreshing = true;
    try {
      const [dataset, progress] = await Promise.all([
        loadSurveyPoints(state.dataset, attempt.signal).catch(() => null),
        includeProgress ? loadProgress(attempt.signal) : Promise.resolve(null),
      ]);
      if (disposed || attempt.signal.aborted || model !== state) return;
      if (dataset) { if (!dataset.storedAt) freshAt = Date.now(); state.replaceDataset(dataset); }
      if (includeProgress) settleProgress(state, progress);
    } finally { refreshing = false; }
  }
  // Build stages move while the points do not: a crew reports on esdm.cloud/lapangan in another tab and
  // comes back here. The stage list is small, so every return fetches it, and an open tab refreshes it
  // every STALE_MS without re-downloading points.geojson.
  async function refreshProgress() {
    const state = model, attempt = controller; if (!state || !attempt || refreshing || refreshingProgress) return;
    refreshingProgress = true;
    try {
      const progress = await loadProgress(attempt.signal);
      if (!disposed && !attempt.signal.aborted && model === state) settleProgress(state, progress);
    } finally { if (controller === attempt) refreshingProgress = false; }
  }
  // Data stays current without the reader doing anything: a failed first load retries, a stored copy is
  // swapped for fresh data, and an active map checks via lightweight HEAD (ETag / X-Publication-ID) on
  // tab/window return and every 15 s so published admin changes appear silently without a manual reload.
  const POLL_MS = 15_000, STALE_MS = 60_000, PROGRESS_RETRY_MS = 30_000, CHECK_COOLDOWN_MS = 2_000;
  async function checkAndRefresh(withProgress: boolean) {
    const state = model, attempt = controller; if (!state || !attempt || refreshing || checking) return;
    checking = true; lastCheckAt = Date.now();
    try {
      const status = await checkPointsVersion(state.dataset.versionTag, attempt.signal);
      if (disposed || attempt.signal.aborted || model !== state) return;
      if (status === 'changed' || (status === 'unsupported' && Date.now() - freshAt > STALE_MS)) {
        await refresh(withProgress);
      } else {
        if (status === 'unchanged') freshAt = Date.now();
        if (withProgress) void refreshProgress();
      }
    } finally { checking = false; }
  }
  function reconnect(force = false, fromPoll = false) {
    // force: the reader pressed Perbarui, or the worker has news; otherwise a phone that knows it is offline waits.
    if (disposed || document.visibilityState !== 'visible' || (!force && navigator.onLine === false)) return;
    if (!model) { if (error) load(); return; }
    if (force || model.storedAt) { void refresh(); return; }
    if (Date.now() - lastCheckAt < CHECK_COOLDOWN_MS) return;
    const progressAge = progressAt ? Date.now() - progressAt : 0;
    const progressDue = !fromPoll || (!model.progress && model.progressFailed && progressAge >= PROGRESS_RETRY_MS) || (!!model.progress && progressAge >= STALE_MS);
    void checkAndRefresh(progressDue);
  }
  onMount(() => {
    const stopConnection = connection.start();
    load();
    const wake = () => reconnect(), poll = setInterval(() => reconnect(false, true), POLL_MS);
    // The service worker says when a slow download it was still finishing has landed in its store.
    const fromWorker = (event: MessageEvent) => { if (event.data?.type === 'puts-data-updated') reconnect(true); };
    // Hidden is the last moment the page is sure to run: a phone may discard the tab without another event.
    const remember = () => { if (model && touchDevice) rememberOpenDetail(model.selectedNomor); };
    const hide = () => { if (document.visibilityState === 'hidden') remember(); };
    addEventListener('online', wake); addEventListener('focus', wake); document.addEventListener('visibilitychange', wake); document.addEventListener('visibilitychange', hide); addEventListener('pagehide', remember); navigator.serviceWorker?.addEventListener('message', fromWorker);
    return () => { disposed = true; stopConnection(); clearInterval(poll); removeEventListener('online', wake); removeEventListener('focus', wake); document.removeEventListener('visibilitychange', wake); document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', remember); navigator.serviceWorker?.removeEventListener('message', fromWorker); locator.dispose(); controller?.abort(); cancelAnimationFrame(fitFrame); clearTimeout(fitTimer); for (const name of ['is-popup-open', 'is-panel-open', 'is-panel-half', 'is-sidebar-collapsed', 'is-data-unavailable']) document.body.classList.remove(name); };
  });
  $effect(() => { document.body.classList.toggle('is-popup-open', !!model?.selected); document.body.classList.toggle('is-panel-open', !!model?.panelOpen); if (model?.panelOpen) document.body.classList.add('has-opened-sheet'); document.body.classList.toggle('is-panel-half', model?.sheetSnap === 'half'); document.body.classList.toggle('is-sidebar-collapsed', !!model?.sidebarCollapsed); document.body.classList.toggle('is-data-unavailable', !model); });
  $effect(() => {
    if (!model || !adapter) return;
    const revision = model.fitRevision; if (revision === appliedFit) return; appliedFit = revision;
    cancelAnimationFrame(fitFrame); clearTimeout(fitTimer);
    const state = model, instance = adapter, reason = state.fitReason;
    const options = reason === 'initial' ? { duration: 0, maxZoom: 15 } : reason === 'region' ? { duration: 700, maxZoom: state.activeRegion ? 14 : 15 } : { duration: 500, maxZoom: 16 };
    const schedule = () => { fitFrame = requestAnimationFrame(() => { if (!disposed && !state.selectedNomor) instance.fitToPoints(state.visibleIds, options); }); };
    if (!untrack(() => state.selectedNomor)) { if (reason === 'search') fitTimer = setTimeout(schedule, 250); else schedule(); }
  });
  $effect(() => { const progress = model?.progress; if (progress && adapter) adapter.setProgress(progress); });
  // The tab title names the year on screen, as the panel's heading does.
  $effect(() => { const year = model?.year; if (year) document.title = document.title.replace(/\b20\d\d\b/, String(year)); });
  $effect(() => { if (model?.selectedNomor) { cancelAnimationFrame(fitFrame); clearTimeout(fitTimer); } });
  function fitAll() { if (model) { clearTimeout(fitTimer); cancelAnimationFrame(fitFrame); model.select(null); adapter?.fitToPoints(model.visibleIds); } }
  async function expandSidebar() { if (model) { model.sidebarCollapsed = false; await tick(); adapter?.updateSize(); document.getElementById('list-search')?.focus({ preventScroll: true }); } }
</script>
<svelte:window onresize={() => { if (model) { if (innerWidth >= 960) model.panelOpen = false; else model.sidebarCollapsed = false; } }} onkeydown={event => { if (event.key === 'Escape' && model) { if (document.activeElement?.id === 'list-search' && model.query) model.query = ''; else { if (innerWidth < 960 && document.activeElement?.closest('#sidebar .sidebar-scroll, #sidebar .sidebar-footer')) document.getElementById('sheet-handle')?.focus({ preventScroll: true }); model.select(null); model.panelOpen = false; } } }} />
<div class="app-shell">
  <header class="masthead"><img class="masthead-lambang" src={lambang} srcset={lambangSrcset} sizes="30px" alt="Lambang Provinsi Jambi" width="36" height="38"/><div class="masthead-copy"><p class="masthead-kicker">Dinas ESDM Provinsi Jambi</p><h1 class="masthead-title">Sebaran PUTS {model?.year ?? DEFAULT_YEAR}</h1></div></header>
  {#if model}
    <Sidebar state={model} onfit={fitAll} onrefresh={() => reconnect(true)} {refreshing} {locator}/>
    <button id="panel-toggle" class="panel-toggle" type="button" aria-controls="sidebar" aria-expanded={!model.sidebarCollapsed} aria-label="Tampilkan daftar" onclick={expandSidebar}><Icon name="collapse"/></button>
    <main class="map-frame"><MapView state={model} {locator} {connection} bind:adapter/><LayerPanel state={model}/></main>
    <Legend state={model}/><MobileHints busy={model.panelOpen || !!model.selected}/>
  {:else}
    <aside id="sidebar" class="loading-panel" aria-label="Daftar titik PUTS"><YearRail/><div class="atlas-head"><div><p class="atlas-head__org">Dinas ESDM Provinsi Jambi</p><h1 class="atlas-head__title">Sebaran PUTS {DEFAULT_YEAR}</h1></div></div><div class="data-state" role="status">{#if error}<h2>Data titik belum tersedia</h2><p>{error}</p><button type="button" onclick={load}>Coba lagi</button>{:else}<div class="data-loading"><span class="data-loading__spinner" aria-hidden="true"></span><p>Memuat data titik…</p></div>{/if}</div></aside><main class="map-frame"></main>
  {/if}
  <ConnectionStatus {connection} hasData={!!model}/>
</div>
