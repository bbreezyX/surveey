<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { StatusFilter } from '../../shared/survey/types';
  import { latestDocumentationDate } from '../../shared/survey/dates';
  import type { SurveyState } from '../state/survey.svelte';
  import { createSheetGesture } from '../state/sheet-gesture';
  import Locator from './Locator.svelte';
  import { STATUS_LABEL, countOfficialPoints } from '../../shared/survey/status';
  import RegionGrid from './RegionGrid.svelte';
  import PointList from './PointList.svelte';
  import Icon from './Icon.svelte';
  import NearbyList from './NearbyList.svelte';
  import ProgressSummary from './ProgressSummary.svelte';
  import StageBar from './StageBar.svelte';
  import ProgressGrid from './ProgressGrid.svelte';
  import WorkList from './WorkList.svelte';
  import ProgressSkeleton from './ProgressSkeleton.svelte';
  import TodayChip from './TodayChip.svelte';
  import LiveStatus from './LiveStatus.svelte';
  import YearRail from './YearRail.svelte';
  import { thumbnail } from '../map/shapes';
  import type { RegionFeature } from '../../shared/survey/types';
  import { doneShare, stageShare, STAGE_COUNT_LABEL, tallyStages, todayTally, WORK_DONE } from '../../shared/survey/progress';
  import type { ListMode } from '../state/work-memory';
  import type { Locator as GpsLocator } from '../state/locate.svelte';
  let { state, onfit, onrefresh, refreshing = false, locator }: { state: SurveyState; onfit: () => void; onrefresh: () => void; refreshing?: boolean; locator: GpsLocator } = $props();
  let sidebar: HTMLElement, scroller: HTMLDivElement, near: HTMLDivElement;
  // Absent while an empty year hides the search row. Only read inside handlers, never by a template or an
  // effect, so it needs no reactivity (and `state` is this component's prop, not the rune).
  // svelte-ignore non_reactive_update
  let search: HTMLInputElement | undefined;
  const gesture = createSheetGesture(
    () => sidebar,
    () => state.sheetSnap,
    snap => {
      if (snap !== 'closed' && state.selectedNomor) {
        state.dismissDetailToSheet(snap);
      } else {
        state.sheetSnap = snap;
        if (snap === 'closed') state.select(null);
      }
    },
    () => document.body.classList.remove('is-sheet-hinting', 'is-sheet-nudging'),
    () => !!state.selected,
  );
  const regionPoints = $derived(state.points.filter(point => point.kabupaten === state.activeRegion));
  const filterFlags = $derived((['duplikat', 'belum'] as const).filter(key => regionPoints.some(point => point[key] && !point.cadangan)));
  const regionCount = $derived(countOfficialPoints(regionPoints));
  const filterCount = $derived(state.statusFilter ? regionPoints.filter(point => point[state.statusFilter!] && !point.cadangan).length : 0);
  const summary = $derived(state.statusFilter ? state.query ? `${state.count} dari ${filterCount} ${STATUS_LABEL[state.statusFilter].count}` : `${filterCount} ${STATUS_LABEL[state.statusFilter].count} dari ${regionCount} titik` : `${state.count} dari ${regionCount} titik`);
  // The progress view replaces the atlas and the kabupaten list while nothing is searched; a search always
  // answers with the ordinary list, whichever view is chosen.
  const progressView = $derived(state.listMode === 'progres' && !state.query);
  const provinceTally = $derived(state.progress ? tallyStages(state.points, state.progress, state.pending) : null);
  const regionTally = $derived(state.progress ? tallyStages(regionPoints, state.progress, state.pending) : null);
  // "Hari ini" (mockup E): a chip by the province total, "+n" in the legend, a chip on each kabupaten that moved.
  // Nothing at all on a day with no stage recorded yet, rather than a row of zeros.
  const repairsToday = $derived(state.progress ? todayTally(state.points, state.repairsToday).list : []);
  const today = $derived(state.progress && state.today?.length ? todayTally(state.points, state.today, state.stageFilter) : null);
  // What the one live region (LiveStatus) says for whichever count line shows. The count lines themselves are not
  // live, and neither is the list: it used to sit in an aria-live wrapper, so each keystroke queued every
  // re-rendered row.
  // A year announced before its units are published (mockups/tahun, B): the panel says so in place of the
  // search, counts and list, and offers the newest year that has units. With no units in any year the plain
  // "nothing to show" line stays.
  const emptyYear = $derived(!state.points.length);
  const fallbackYear = $derived(state.years.find(entry => entry.count > 0 && entry.year !== state.year)?.year ?? null);
  const emptyOutline = $derived(emptyYear ? thumbnail(state.dataset.dissolved.features[0] as RegionFeature | undefined, [], 200, 132).path : '');
  const liveText = $derived(
    emptyYear ? fallbackYear ? `Data PUTS ${state.year} belum tersedia` : 'Belum ada titik untuk ditampilkan'
    : progressView
      ? state.stageFilter !== null && state.progress
        ? `${state.count} titik ${STAGE_COUNT_LABEL[state.stageFilter].toLowerCase()}`
        : state.activeRegion
          ? regionTally ? `Progres tahapan pekerjaan ${stageShare(regionTally)}%, ${regionTally.stages[WORK_DONE]} dari ${regionTally.total} titik selesai (${doneShare(regionTally)}%)` : ''
          : provinceTally ? `Progres tahapan pekerjaan ${stageShare(provinceTally)}%, ${provinceTally.stages[WORK_DONE]} dari ${provinceTally.total} titik selesai (${doneShare(provinceTally)}%)` : state.progressFailed ? '' : 'Memuat progres dari energytech.id…'
      : state.activeRegion
        ? state.query || state.statusFilter ? summary : ''
        : state.query ? `${state.count} titik cocok di ${new Set(state.visiblePoints.map(point => point.kabupaten)).size} kabupaten` : `${state.count} titik PUTS di ${state.regionNames.length} kabupaten/kota`,
  );
  let enterTimer: ReturnType<typeof setTimeout> | undefined;
  const latest = $derived(latestDocumentationDate(state.points.map(point => point.tanggal)));
  // Set only when the service worker answered from its stored copy (no or too slow a connection).
  const storedLabel = $derived(state.storedAt ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(state.storedAt) : '');
  const dateLabel = $derived(latest ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(latest) : '');
  async function openRegion(name: string | null, filter: StatusFilter = null, waiting = false) {
    const previous = state.activeRegion; state.openRegion(name, filter); if (waiting) state.showWaitingFirst(); await tick();
    if (waiting && scroller) {
      // On phones (and short desktop windows) the due groups above Menunggu Diperiksa push its opened rows below
      // the fold; scroll directly to the waiting group after the list resets to top so the reader lands on it.
      const group = scroller.querySelector<HTMLDetailsElement>('details.work-group[data-waiting]');
      if (group) {
        const scrollerRect = scroller.getBoundingClientRect(), groupRect = group.getBoundingClientRect();
        const half = state.sheetSnap === 'half' && window.innerWidth < 960
          ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-half')) || Math.round(window.innerHeight * 0.48)
          : 0;
        const visibleHeight = half ? Math.max(80, half - (scrollerRect.top - sidebar.getBoundingClientRect().top)) : scroller.clientHeight;
        const offset = groupRect.top - scrollerRect.top;
        if (offset < 0 || offset + groupRect.height > visibleHeight) {
          scroller.scrollTop += offset;
          syncScroll();
        }
      }
    }
    if (name !== previous) { sidebar.removeAttribute('data-enter'); void sidebar.offsetWidth; sidebar.dataset.enter = name ? 'fwd' : 'back'; clearTimeout(enterTimer); enterTimer = setTimeout(() => sidebar.removeAttribute('data-enter'), 320); }
    if (name) sidebar.querySelector<HTMLButtonElement>('.atlas-back')?.focus({ preventScroll: true });
    else [...sidebar.querySelectorAll<HTMLButtonElement>('[data-region]')].find(button => button.dataset.region === previous)?.focus({ preventScroll: true });
  }
  // The tab keeps focus, so a keyboard reader can step on to the next year; the panel's contents slide in as
  // they do when a kabupaten opens, and the list starts from its top.
  async function pickYear(year: number) {
    if (year === state.year) return;
    state.year = year; await tick();
    sidebar.removeAttribute('data-enter'); void sidebar.offsetWidth; sidebar.dataset.enter = 'fwd'; clearTimeout(enterTimer); enterTimer = setTimeout(() => sidebar.removeAttribute('data-enter'), 320);
  }
  // From the empty year's button, focus follows to the tab of the year it opened.
  async function showYear(year: number) { await pickYear(year); sidebar.querySelector<HTMLButtonElement>(`.year-tab[aria-pressed="true"]`)?.focus({ preventScroll: true }); }
  async function collapse() { state.sidebarCollapsed = true; await tick(); document.getElementById('panel-toggle')?.focus({ preventScroll: true }); }
  // The skeleton comes back while the map asks energytech.id again; a second miss brings the message back. The button
  // leaves with its message, so focus moves to the Progres switch instead of falling to the page.
  async function retryProgress() { state.progressFailed = false; onrefresh(); await tick(); if (document.activeElement === document.body) sidebar.querySelector<HTMLButtonElement>('.list-mode [aria-pressed="true"]')?.focus({ preventScroll: true }); }
  // "Perbarui" stays focusable while it works (aria-disabled, not disabled, which would drop focus), and leaves
  // with its line once fresh data arrives; focus then goes to the search rather than the page.
  let storedHadFocus = false;
  $effect.pre(() => { void storedLabel; storedHadFocus = !!document.activeElement?.closest('.sidebar-footer__stored'); });
  $effect(() => { if (!storedLabel && storedHadFocus) { storedHadFocus = false; search?.focus({ preventScroll: true }); } });
  // The closed phone sheet peeks down to the nearest-unit card while it shows, else to the point count under
  // the search (all units, or the search's matches), so the total is on screen without opening the list. A
  // kabupaten keeps its count in the header above the search, so its peek still ends at the search. The count
  // block carries its own bottom padding, so it needs none of the 14px the other two get.
  // On a phone a tab always opens the full sheet. Half-height is kept for coming back from a closed detail
  // onto its row; a tab swaps to another list, where that row is no longer the point, and the progress grid
  // and work list need the height. A detail card still open behind the bar closes the way a pull-up does,
  // so no stale card is left under the sheet.
  function pickMode(mode: ListMode) {
    state.listMode = mode;
    if (innerWidth >= 960) return;
    if (state.selectedNomor) state.dismissDetailToSheet('full');
    else state.sheetSnap = 'full';
  }
  function measurePeek() {
    if (!sidebar || window.innerWidth >= 960) return;
    const root = document.documentElement.style;
    const handle = sidebar.querySelector<HTMLElement>('#sheet-handle');
    const bar = handle ? Math.max(handle.offsetHeight, window.innerHeight <= 500 ? 36 : 48) : 48;
    root.setProperty('--sheet-bar', `${Math.round(bar)}px`);
    const cap = Math.max(180, window.innerHeight - 150);
    const half = Math.round(Math.min(Math.max(window.innerHeight * 0.48, 290), Math.min(400, cap)));
    root.setProperty('--sheet-half', `${half}px`);
    if (state.panelOpen || state.selected) return;
    const search = sidebar.querySelector<HTMLElement>('.panel-search'), card = near?.firstElementChild, mode = sidebar.querySelector<HTMLElement>('#panel-meta > .list-mode'), summary = sidebar.querySelector<HTMLElement>('#panel-meta > .atlas-summary');
    const end = Math.max(
      card instanceof HTMLElement && card.offsetHeight ? card.offsetTop + card.offsetHeight + 14 : 0,
      summary?.offsetHeight ? summary.offsetTop + summary.offsetHeight : 0,
      mode?.offsetHeight ? mode.offsetTop + mode.offsetHeight + 12 : 0,
      search?.offsetHeight ? search.offsetTop + search.offsetHeight + 14 : 0,
    );
    if (end) root.setProperty('--sheet-peek', `${Math.round(end)}px`);
  }
  onMount(() => { const observer = new ResizeObserver(measurePeek); observer.observe(sidebar); observer.observe(sidebar.querySelector('#sheet-handle')!); observer.observe(sidebar.querySelector('#panel-top')!); observer.observe(sidebar.querySelector('#panel-meta')!); observer.observe(near); window.addEventListener('resize', measurePeek); return () => { clearTimeout(enterTimer); gesture.dispose(); observer.disconnect(); window.removeEventListener('resize', measurePeek); document.documentElement.style.removeProperty('--sheet-peek'); document.documentElement.style.removeProperty('--sheet-half'); document.documentElement.style.removeProperty('--sheet-bar'); }; });
  let scrollInitialized = false;
  $effect(() => {
    state.activeRegion; state.statusFilter; state.stageFilter; state.query; state.listMode; state.year;
    // A new scroller already starts at zero. Writing scrollTop on its first
    // effect forced a full layout while the rest of the map was still mounting.
    if (scroller && scrollInitialized) scroller.scrollTop = 0;
    scrollInitialized = true;
  });
  $effect(() => {
    const snap = state.sheetSnap, recent = state.recentNomor, selected = state.selectedNomor;
    if (snap === 'closed') { void tick().then(measurePeek); return; }
    if (snap !== 'half' || !recent || window.innerWidth >= 960) return;
    // Keep the just-closed point inside the half-sheet's visible area so the reporter resumes right there.
    void tick().then(() => {
      if (state.sheetSnap !== 'half' || state.recentNomor !== recent || !scroller) return;
      const card = scroller.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(recent)}"]`);
      if (!card) return;
      const group = card.closest<HTMLDetailsElement>('details.work-group');
      if (group && !group.open) group.open = true;
      const half = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-half')) || Math.round(window.innerHeight * 0.48);
      const visibleHeight = Math.max(80, half - (scroller.getBoundingClientRect().top - sidebar.getBoundingClientRect().top));
      const offset = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const stickyTop = scroller.querySelector<HTMLElement>('.atlas-section, .work-group[open] > summary')?.offsetHeight ?? 0;
      if (offset < stickyTop + 4 || offset + card.offsetHeight > visibleHeight - 8) {
        const top = scroller.scrollTop + offset - Math.max(stickyTop + 8, (visibleHeight - card.offsetHeight) / 3);
        scroller.scrollTo({ top: Math.max(0, top), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    });
  });
  function syncScroll() {
    sidebar.classList.toggle('is-scrolled', scroller.scrollTop > 2);
    const heads = [...scroller.querySelectorAll<HTMLElement>('.atlas-section')]; const top = scroller.getBoundingClientRect().top;
    const stuck = heads.filter(head => head.getBoundingClientRect().top <= top + 1).at(-1);
    for (const head of heads) head.classList.toggle('is-stuck', scroller.scrollTop > 2 && head === stuck);
  }
</script>
<aside id="sidebar" aria-label="Daftar titik PUTS" bind:this={sidebar} inert={state.sidebarCollapsed} data-screen={state.activeRegion ? 'items' : 'groups'}>
  <YearRail {state} onpick={pickYear}/>
  <button id="sheet-handle" type="button" aria-controls="sidebar" aria-expanded={state.panelOpen} aria-label={state.sheetSnap === 'full' ? 'Tutup daftar titik' : state.sheetSnap === 'half' ? 'Lihat daftar lengkap' : 'Lihat daftar titik'} onclick={gesture.click} onkeydown={gesture.key} onpointerdown={gesture.down} onpointermove={gesture.move} onpointerup={gesture.up} onpointercancel={gesture.cancel} onlostpointercapture={gesture.cancel}>
    <span class="sheet-handle__grabber" aria-hidden="true"></span><span class="sheet-handle__text" aria-hidden="true">{state.sheetSnap === 'full' ? 'Tutup Daftar Titik' : state.sheetSnap === 'half' ? 'Lihat Daftar Lengkap' : state.selected && state.activeRegion ? `Lihat Daftar Titik · ${state.activeRegion}` : 'Lihat Daftar Titik'}</span>
  </button>
  <div class="panel-top" id="panel-top">
    {#if state.activeRegion}
      <div class="atlas-detail"><div class="atlas-detail__bar"><button class="atlas-back" type="button" aria-label="Kembali ke semua wilayah" onclick={() => openRegion(null)}><Icon name="back" size={16}/><span class="atlas-back__label">Semua Wilayah</span></button><button class="panel-collapse" type="button" aria-label="Sembunyikan daftar" onclick={collapse}><Icon name="collapse"/></button></div>
        <div class="atlas-detail__main"><div><h1>{state.activeRegion}</h1>{#if progressView && regionTally}<p>Progres Tahapan Pekerjaan <b>{stageShare(regionTally)}%</b></p>
          <p>Titik Selesai <b>{regionTally.stages[WORK_DONE]}/{regionTally.total}</b> · {doneShare(regionTally)}%</p>{:else}<p><b>{countOfficialPoints(regionPoints)}</b> titik<span class="atlas-detail__kec">{' '}di <b>{new Set(regionPoints.filter(p => !p.cadangan).map(p => p.display.kecamatan)).size}</b> kecamatan</span></p>{/if}</div><div class="atlas-locator" role="img" aria-label={`Letak ${state.activeRegion} di Provinsi Jambi`}><Locator regions={state.dataset.boundaries} active={state.activeRegion}/></div></div></div>
    {:else}<div class="atlas-head"><div><p class="atlas-head__org">Dinas ESDM Provinsi Jambi</p><h1 class="atlas-head__title">Sebaran PUTS {state.year}</h1></div><button class="panel-collapse" type="button" aria-label="Sembunyikan daftar" onclick={collapse}><Icon name="collapse"/></button></div>{/if}
  </div>
  {#if !emptyYear}<search class="panel-search-row"><div class="panel-search"><span class="panel-search__icon"><Icon name="search" size={18}/></span><input id="list-search" type="search" aria-label="Cari titik PUTS" placeholder={state.activeRegion ? `Cari dalam ${state.activeRegion}…` : "Cari lokasi atau kabupaten…"} title="Cari titik, lokasi, kabupaten, atau koordinat" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" bind:value={state.query} bind:this={search} onfocus={() => { if (innerWidth < 960) state.panelOpen = true; }}/>{#if state.query}<button class="panel-search__clear" id="list-search-clear" type="button" aria-label="Hapus pencarian" onclick={() => { state.query = ''; search?.focus({ preventScroll: true }); }}><Icon name="close" size={16}/></button>{/if}</div><button class="locate-btn" class:is-seeking={locator.status === 'seeking'} type="button" aria-label="Terdekat, titik di dekatku" title={locator.status === 'off' ? 'Tampilkan titik di dekat lokasiku' : 'Matikan lokasi'} aria-pressed={locator.status !== 'off'} onclick={locator.toggle}><Icon name="locate" size={22}/><span class="locate-btn__label">Terdekat</span></button></search>{/if}
  <!-- Under the search so the phone sheet's peek carries the nearest unit, not just the search field. -->
  <div class="sheet-near" bind:this={near}><NearbyList {state} {locator}/></div>
  <div class="panel-meta" id="panel-meta">
    <!-- Two pressed-state buttons, as the status pills are: Sebaran is today's atlas and list, Progres the build
         stages and each kabupaten's work list. Hidden while a search answers, and on a closed phone sheet.
         The share on Progres invites a reader still on Sebaran; once Progres is open the same number sits
         in the total, and showing it twice read as noise. The total sets "182/500" and "36%" equally large
         on one row under one "Progres" (mockups/survey/k-total-progres.html, B): as the small end
         of a sentence the share went unread, a separate "% selesai" read as any stage, and one label for
         both figures keeps "terpasang" from repeating. The stage bar sits right under them, so its green
         run is that share; the list below keeps only the legend. -->
    {#if !state.query && !emptyYear}<div class="list-mode" data-mode={state.listMode} role="group" aria-label="Tampilan daftar">
      <span class="list-mode__thumb" aria-hidden="true"></span>
      <button type="button" aria-pressed={state.listMode === 'sebaran'} onclick={() => pickMode('sebaran')}><span>Sebaran</span></button>
      <button type="button" aria-pressed={state.listMode === 'progres'} onclick={() => pickMode('progres')}><span>Progres</span>{#if provinceTally && state.listMode === 'sebaran'}<span class="list-mode__share">{stageShare(provinceTally)}%</span>{/if}</button>
    </div>{/if}
    {#if !emptyYear}{#if progressView}
      {#if !state.activeRegion}
        <div class="atlas-summary atlas-summary--total atlas-summary--progress">
          <div class="progress-total__top">
            <span>Progres Tahapan Pekerjaan</span>
            {#if today?.list.length || repairsToday.length}<TodayChip {state} list={today?.list ?? []} repairs={repairsToday}/>{/if}
          </div>
          {#if provinceTally}
            <div class="progress-metrics">
              <b class="progress-total__pct">{stageShare(provinceTally)}<small>%</small></b>
              <span class="progress-finished">Titik Selesai
                <strong>{provinceTally.stages[WORK_DONE]}/{provinceTally.total} · {doneShare(provinceTally)}%</strong>
              </span>
            </div>
            <StageBar tally={provinceTally}/>
          {:else if state.progressFailed}
            <span>Progres belum tersedia</span>
          {:else}
            <span class="visually-hidden">Memuat progres dari energytech.id…</span>
            <span class="skel skel--pct" aria-hidden="true"></span>
            <span class="skel skel--bar" aria-hidden="true"></span>
          {/if}
        </div>
      {/if}
    {:else if state.activeRegion}
      {#if filterFlags.length}<div class="atlas-pills" role="group" aria-label="Saring menurut status">
        <button class="atlas-pill" aria-pressed={state.statusFilter === null} onclick={() => state.setFilter(null)}>Semua <b>{countOfficialPoints(regionPoints)}</b></button>
        {#each filterFlags as key (key)}
          {#if regionPoints.some(point => key === 'duplikat' ? point.duplikat : key === 'belum' ? point.belum : point.cadangan)}
            <button class="atlas-pill" aria-pressed={state.statusFilter === key} onclick={() => state.setFilter(state.statusFilter === key ? null : key)}><span class={`atlas-pill__swatch atlas-pill__swatch--${key}`} aria-hidden="true"></span>{STATUS_LABEL[key === 'duplikat' ? 'duplikat' : 'belum'].short} <b>{regionPoints.filter(point => point[key] && !point.cadangan).length}</b></button>
          {/if}
        {/each}
      </div>{/if}<p class="atlas-hint" class:is-generic={!state.query && !state.statusFilter}>{state.query || state.statusFilter ? summary : 'Pilih nomor titik untuk melihatnya di peta.'}</p>
    {:else if state.query}<p class="atlas-summary">{state.count} titik cocok di {new Set(state.visiblePoints.map(point => point.kabupaten)).size} kabupaten</p>
    {:else}<div class="atlas-summary atlas-summary--total"><p class="atlas-total"><b class="atlas-total__num">{state.count}</b><span class="atlas-total__label"><span>Titik PUTS</span><span>di <b>{state.regionNames.length}</b> kabupaten/kota</span></span></p><button id="fit-map" type="button" class="atlas-fit" aria-label="Lihat semua" title="Tampilkan semua titik di peta" onclick={onfit}><Icon name="fit" size={16}/><span>Lihat Semua</span></button></div>{/if}{/if}
  </div>
  <LiveStatus text={liveText}/>
  <div class="sidebar-scroll" class:is-empty-year={emptyYear} bind:this={scroller} onscroll={syncScroll}><div id="list-data">{#if emptyYear}{#if fallbackYear}<div class="panel-empty year-empty"><svg class="year-empty__map" viewBox="0 0 200 132" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d={emptyOutline}/></svg><p class="panel-empty__title">Data PUTS {state.year} belum tersedia</p><p>Titik akan ditampilkan setelah lokasi ditetapkan.</p><div class="panel-empty__actions"><button type="button" onclick={() => showYear(fallbackYear!)}>Lihat sebaran {fallbackYear}</button></div></div>{:else}<p class="list-empty">Belum ada titik untuk ditampilkan.</p>{/if}{:else if progressView}{#if !state.progress}{#if state.progressFailed}<div class="panel-empty progress-failed" role="status"><p class="panel-empty__title">Gagal memuat progres</p><p>energytech.id tidak merespons. Peta tetap berjalan dan mencoba lagi otomatis.</p><div class="panel-empty__actions"><button type="button" onclick={retryProgress}>Coba lagi</button></div></div>{:else}<ProgressSkeleton {state}/>{/if}{:else if state.activeRegion}<WorkList {state} progress={state.progress} openWaiting={state.waitingFirst}/>{:else}<ProgressSummary {state} progress={state.progress} onopen={(name, waiting) => openRegion(name, null, waiting)} todaySteps={today?.steps}/><ProgressGrid {state} progress={state.progress} onopen={name => openRegion(name)} todayIn={today?.byRegion}/>{/if}{:else if !state.activeRegion && !state.query}<RegionGrid {state} onopen={openRegion}/>{:else}<PointList {state}/>{/if}</div></div>
  <p class="sidebar-footer"><span class="sidebar-footer__title">Survey Lapangan &amp; Pelaksanaan</span><span class="sidebar-footer__meta">{dateLabel ? `s.d. ${dateLabel} · ` : ''}Dinas ESDM Jambi</span>{#if storedLabel}<span class="sidebar-footer__stored" role="status">Data tersimpan {storedLabel} — koneksi lemah atau terputus. <button type="button" onclick={() => { if (!refreshing) onrefresh(); }} aria-disabled={refreshing}>{refreshing ? 'Memperbarui…' : 'Perbarui'}</button></span>{/if}</p>
</aside>
