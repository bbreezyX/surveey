<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { createSurveyMap, type SurveyMapAdapter, type LayerKey } from '../map/create-map';
  import type { SurveyState } from '../state/survey.svelte';
  import type { SurveyPoint } from '../../shared/survey/types';
  import type { Locator } from '../state/locate.svelte';
  import type { Connection } from '../state/connection.svelte';
  import { nearestPoints, suggestable, isHere } from '../state/nearby';
  import PointPopup from './PointPopup.svelte';
  import Icon from './Icon.svelte';
  // `state` is renamed here: a prop called state would shadow the $state rune the closing card needs.
  let { state: survey, locator, connection, adapter = $bindable(null) }: { state: SurveyState; locator: Locator; connection: Connection; adapter?: SurveyMapAdapter | null } = $props();
  // Only the first fix of each session moves the map; after that the reader pans freely while the dot follows.
  let framed = false;
  const nearest = $derived(locator.fix ? nearestPoints(suggestable(survey.points, survey.layers), locator.fix, 1)[0] ?? null : null);
  let target: HTMLDivElement, popup: HTMLDivElement, content: HTMLDivElement;
  function scrollHint() { const scroller = innerWidth < 960 ? popup : content; popup.classList.toggle("is-scrollable", scroller.scrollHeight - scroller.clientHeight > 4); popup.classList.toggle("is-scroll-end", scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4); }
  let returnFocus: HTMLElement | null = null;
  // The card keeps its last point while it animates out: cleared at once it would collapse to an empty shell,
  // and display:none would cut the exit. `closeRun` drops a finished exit that a newer open or close overtook.
  let shown = $state<SurveyPoint | null>(null), closing = $state(false), closeRun = 0;
  $effect(() => {
    const point = survey.selected, run = ++closeRun;
    if (point) { shown = point; closing = false; return; }
    if (!untrack(() => shown)) return;
    closing = true;
    tick().then(async () => {
      // Reduced motion or an already hidden card runs nothing; then the card goes at once.
      const running = popup.getAnimations();
      if (running.length) await Promise.race([Promise.allSettled(running.map(animation => animation.finished)), new Promise(resolve => setTimeout(resolve, 600))]);
      if (run !== closeRun) return;
      shown = null; closing = false; adapter?.hidePopup();
    });
  });
  let nudgeTimer: ReturnType<typeof setTimeout> | undefined;
  async function closeDetail() {
    const nomor = survey.selectedNomor; survey.closeDetail(); await tick(); if (nomor) adapter?.centerAfterClose(nomor);
    // On phones the sheet stops at half height here. Nudge it upward once so the reader sees it can be pulled
    // up to the full list; any touch removes the class (Sidebar stopHints, MobileHints), 2.3s covers delay + run.
    if (nomor && survey.sheetSnap === 'half') {
      clearTimeout(nudgeTimer); document.body.classList.add('is-sheet-nudging');
      nudgeTimer = setTimeout(() => document.body.classList.remove('is-sheet-nudging'), 2300);
    }
  }
  onMount(() => {
    let instance: SurveyMapAdapter | null = null, disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // OL setup reads layout and builds canvas layers. Give the completed
    // sidebar/header a paint first instead of doing all of that in Svelte's
    // mounting microtask. A frame followed by a task works on older phones too.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        if (disposed) return;
        // Read the latest state: search, linked selection or GPS may already
        // have changed while setup was queued. Share the effect's point array
        // to avoid immediately replacing all freshly created features.
        instance = createSurveyMap({ target, popup, dataset: { ...survey.dataset, points: survey.points }, onSelect: id => id ? survey.select(id) : closeDetail(), onBasemapFallback: () => { survey.layers.google = false; survey.layers.esri = true; }, onTileTrouble: () => connection.suspect(), onTilesSlow: slow => { connection.tilesSlow = slow; } });
        adapter = instance;
      }, 0);
    });
    const observer = new ResizeObserver(scrollHint); observer.observe(content);
    return () => { disposed = true; cancelAnimationFrame(frame); clearTimeout(timer); observer.disconnect(); instance?.dispose(); adapter = null; };
  });
  $effect(() => { adapter?.setPoints(survey.points); });
  $effect(() => { adapter?.setImageryOffline(connection.offline); });
  $effect(() => { adapter?.setVisiblePoints(survey.visibleIds); if (survey.selectedNomor && !survey.visibleIds.has(survey.selectedNomor)) survey.select(null); });
  $effect(() => {
    const id = survey.selectedNomor;
    if (id) returnFocus = survey.selectionOrigin;
    adapter?.setSelection(id);
    if (id || !returnFocus) return;
    // On phones the list row that opened the card is visibility:hidden until App's effect marks the sheet open,
    // after this one, and focusing a hidden element does nothing: a keyboard or screen-reader user was dropped at
    // the top of the page. So wait for every effect first. Focus something else took meanwhile (the back button
    // of a kabupaten just opened, the search field) stays there.
    const origin = returnFocus; returnFocus = null;
    void tick().then(() => {
      const active = document.activeElement;
      if (survey.selectedNomor || !origin.isConnected || (active && active !== document.body && !popup?.contains(active))) return;
      origin.focus({ preventScroll: true });
      // Escape closes the phone sheet too, so the row stays hidden; the handle that opens the list again is next best.
      if (document.activeElement !== origin) document.getElementById('sheet-handle')?.focus({ preventScroll: true });
    });
  });
  $effect(() => { if (!adapter) return; const fix = locator.fix; if (!fix) { framed = false; adapter.setUserLocation(null, null); return; } adapter.setUserLocation(fix, nearest?.point ?? null, !!nearest && isHere(nearest.meters, fix.accuracy), !framed && !untrack(() => survey.selectedNomor)); framed = true; });
  $effect(() => { for (const key of Object.keys(survey.layers) as LayerKey[]) adapter?.setLayerVisibility(key, survey.layers[key]); });
</script>
<div id="map" aria-label="Peta sebaran PUTS" aria-busy={!adapter} bind:this={target}></div>
<div id="popup" class="ol-popup" class:is-open={!!survey.selected} class:is-closing={closing} inert={closing} bind:this={popup} onscroll={scrollHint} aria-label="Detail titik PUTS">
  {#if shown}<button id="popup-closer" class="ol-popup-closer" type="button" aria-label="Tutup info titik" onclick={closeDetail}></button>{/if}
  <div id="popup-content" bind:this={content} onscroll={scrollHint}>{#if shown}<PointPopup point={shown} progressFailed={survey.progressFailed} points={survey.points} dataset={survey.dataset} stage={survey.physical ? survey.physical.get(shown.nomor) ?? 0 : null} pending={survey.pending?.get(shown.nomor) ?? null} reported={survey.reportedReceipt}/>{/if}<div class="popup-scroll-fade" aria-hidden="true"></div></div>
</div>
