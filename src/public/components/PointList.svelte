<script lang="ts">
  import { tick } from 'svelte';
  import type { SurveyState } from '../state/survey.svelte';
  import { desaGroups, groupHead, landmarkFor } from '../state/list-model';
  import { STATUS_LABEL } from '../../shared/survey/status';
  import { PENDING_CLOCK_SVG, openPendingStages, pendingLabel, pendingSummary, stageBadgeSvg, stageSummary } from '../../shared/survey/progress';
  // A unit's accepted stage is the pin's badge on its number box, not a pill in words: the stages in words are
  // the Progres view's job, and a green "Terpasang" on nearly every card made this list read as a second copy
  // of it. The words stay in the button's label for screen readers, and in the popup.
  // Real headings under the kabupaten's h1: a kecamatan band is h2 and its desa heads h3; where there is no band
  // (one kecamatan, or a search across all kabupaten) the desa heads are the h2s.
  let { state }: { state: SurveyState } = $props();
  const sections = $derived.by(() => {
    const groups = new Map<string, typeof state.visiblePoints>();
    for (const point of state.visiblePoints) { const key = state.activeRegion ? point.display.kecamatan : ''; const group = groups.get(key) ?? []; group.push(point); groups.set(key, group); }
    return [...groups].map(([key, items]) => ({ title: groups.size > 1 && key ? `Kec. ${key}` : '', items }));
  });
</script>
{#if !state.visiblePoints.length}
  <div class="panel-empty"><p>{state.query ? state.activeRegion ? `Tidak ada titik yang cocok di dalam ${state.activeRegion}.` : 'Tidak ada titik yang cocok dengan pencarian. Coba nomor titik, nama kabupaten, patokan lokasi, nama desa, atau koordinat.' : 'Belum ada titik untuk ditampilkan.'}</p>
    {#if state.query}<div class="panel-empty__actions">{#if state.activeRegion}<button type="button" onclick={() => { state.openRegion(null, null, true); void tick().then(() => document.getElementById('list-search')?.focus({ preventScroll: true })); }}>Cari di semua titik</button>{/if}<button type="button" onclick={() => { state.query = ''; document.getElementById('list-search')?.focus({ preventScroll: true }); }}>Hapus pencarian</button></div>{/if}
  </div>
{:else}
  {#each sections as section (section.title)}
    <div class="atlas-group">
      {#if section.title}<h2 class="atlas-section">{section.title}<span>{section.items.filter(point => !point.cadangan).length} titik</span></h2>{/if}
      {#each desaGroups(section.items) as group (group.label + group.items[0].display.desa)}
        {@const head = groupHead(group, section.title)}
        {@const landmarks = group.items.map(point => landmarkFor(point, `${head.title} ${head.line} ${section.title}`))}
        {@const shared = landmarks.every(mark => mark && mark === landmarks[0]) ? landmarks[0] : ''}
        <div class="atlas-desa">
          <svelte:element this={section.title ? 'h3' : 'h2'} class="atlas-desa__head"><span class="atlas-desa__title">{head.title}</span><span class="atlas-desa__count">{group.items.filter(point => !point.cadangan).length} titik</span></svelte:element>
          {#if head.line}<p class="atlas-desa__note">Rekapan: {head.line}</p>{/if}
          {#if shared}<p class="atlas-desa__note">{shared}</p>{/if}
          <div class="atlas-units">
            {#each group.items as point, index (point.nomor)}
              {@const stage = point.cadangan ? 0 : state.progress?.get(point.nomor) ?? 0}
              {@const pending = point.cadangan ? [] : openPendingStages(stage, state.pending?.get(point.nomor))}
              {@const flags = [point.cadangan ? STATUS_LABEL.cadangan.tag : '', point.duplikat ? STATUS_LABEL.duplikat.tag : '', point.belum ? STATUS_LABEL.belum.tag : ''].filter(Boolean)}
              <button class="atlas-pt" class:is-recent={state.recentNomor === point.nomor} type="button" data-item-id={point.nomor} aria-label={[`Titik ${point.display.code}`, ...flags, point.display.primary, point.repair ? 'Lampu Ditahan · ' + point.repair : '', point.findings?.length ? 'Tahap Ditahan' : '', stage ? stageSummary(stage) : '', pending.length ? pendingSummary(pending) : '', state.recentNomor === point.nomor ? 'Terakhir dilihat' : ''].filter(Boolean).join('. ')} aria-pressed={state.selectedNomor === point.nomor} onclick={event => state.select(point.nomor, event.currentTarget)}>
                <span class="atlas-unit" class:is-active={state.selectedNomor === point.nomor} class:is-cadangan={point.cadangan} class:is-duplikat={point.duplikat} class:is-belum={point.belum} class:has-badge={stage > 0}>{point.display.code}{#if stage}<span class="atlas-unit__badge" aria-hidden="true">{@html stageBadgeSvg(stage)}</span>{/if}</span>
                <span class="atlas-pt__info">
                  {#if !shared && landmarks[index]}<span class="atlas-pt__note">{landmarks[index]}</span>{/if}
                  {#if point.belum}<span class="atlas-pt__coord atlas-pt__coord--none">Belum ada koordinat</span>
                  {:else}<span class="atlas-pt__coord">{point.koordinat.split(', ')[0]}<br/>{point.koordinat.split(', ')[1]}</span>{/if}
                  {#if point.repair}<span class="repair-tag">{point.repair}</span>{/if}
                  {#if point.findings?.length}<span class="finding-tag">Tahap Ditahan</span>{/if}
                  {#if pending.length}<span class="atlas-pt__stages" aria-hidden="true"><span class="atlas-pt__stage is-pending" title={pendingSummary(pending)}>{@html PENDING_CLOCK_SVG}{pendingLabel(pending)}</span></span>{/if}
                </span>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {/each}
{/if}
