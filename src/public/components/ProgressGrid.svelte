<script lang="ts">
  import type { SurveyState } from '../state/survey.svelte';
  import { regionKey } from '../data/regions';
  import { HELD, REPAIR, STAGE_COUNT_LABEL, matchesStageFilter, tallyStages, TODAY_ARROW, WORK_DONE, workBadgeSvg, workGroups, workStep, type SurveyProgress } from '../../shared/survey/progress';
  import Shape from './Shape.svelte';
  // The atlas grid (RegionGrid) counted by build stage: same cells and silhouettes, the dots coloured
  // white / blue / green for not started / under way / terpasang (mockups/survey/j-sel-progres.html, C).
  // Under the name, one list (mockup C2): terpasang first, green, with the total after its count, then the other
  // statuses in the legend's order, names and counts, so one badge never carries two meanings: the quarter pie
  // used to be "Galian Selesai" in the legend and "Perlu cor" here. What to do next is the work list's to say.
  // Units with an open report are already in those counts, as in the legend, so that row stands apart below a line.
  // No stage bar here: the counts already give the split it drew. The province bar keeps the whole.
  // todayIn: steps recorded today per kabupaten (the filtered stage's only, while a filter is on), shown as a chip
  // in the top-right corner.
  let { state, progress, onopen, todayIn = null }: { state: SurveyState; progress: SurveyProgress; onopen: (name: string) => void; todayIn?: ReadonlyMap<string, number> | null } = $props();
  // p0..p2 sort in draw order, so terpasang dots land on top of the rest.
  const dotKind = (nomor: string) => { const step = workStep(progress.get(nomor) ?? 0); return step === WORK_DONE ? 'p2' : step ? 'p1' : 'p0'; };
  const visibleRegions = $derived(state.stageFilter === null ? state.regionNames : state.regionNames.filter(name => state.points.some(point => point.kabupaten === name && matchesStageFilter(point, state.stageFilter!, progress))));
</script>
{#if !visibleRegions.length}
  <div class="panel-empty">
    <p>Tidak ada wilayah pada tahap yang dipilih.</p>
    <div class="panel-empty__actions"><button type="button" onclick={() => state.setStageFilter(null)}>Tampilkan semua tahap</button></div>
  </div>
{:else}
<div class="atlas-grid">
  {#each visibleRegions as name (name)}
    {@const filter = state.stageFilter}
    {@const points = state.points.filter(point => point.kabupaten === name)}
    {@const filteredPoints = filter === null ? points : points.filter(point => matchesStageFilter(point, filter, progress))}
    {@const tally = tallyStages(points, progress, state.pending)}
    {@const groups = workGroups(points, progress, state.pending)}
    {@const rest = ([3, 2, 1, 0, HELD, REPAIR] as const).filter(stage => tally.stages[stage])}
    {@const done = tally.total > 0 && tally.stages[WORK_DONE] === tally.total}
    {@const moved = todayIn?.get(name) ?? 0}
    {@const filteredLabel = filter === null ? '' : `${filteredPoints.length} dari ${tally.total} ${STAGE_COUNT_LABEL[filter].toLowerCase()}`}
    <button class="atlas-cell progress-cell" class:is-done={done} type="button" data-region={name} aria-label={filter !== null ? [name, done && filter === WORK_DONE ? `semua ${tally.total} titik terpasang` : filteredLabel, moved ? `${moved} progres hari ini` : '', 'buka daftar kerja'].filter(Boolean).join(', ') : [name, done ? `semua ${tally.total} titik terpasang` : `${tally.stages[WORK_DONE]} dari ${tally.total} terpasang`, ...rest.map(stage => `${tally.stages[stage]} ${STAGE_COUNT_LABEL[stage].toLowerCase()}`), groups.waiting.length ? `termasuk ${groups.waiting.length} menunggu diperiksa` : '', moved ? `${moved} progres hari ini` : '', 'buka daftar kerja'].filter(Boolean).join(', ')} onclick={() => onopen(name)}>
      {#if done || moved}<span class="progress-cell__corner" aria-hidden="true">{#if moved}<span class="today-chip">{@html TODAY_ARROW}{moved} hari ini</span>{/if}{#if done}<span class="progress-cell__check">{@html workBadgeSvg(WORK_DONE)}</span>{/if}</span>{/if}
      <span class="atlas-cell__shape"><Shape region={state.dataset.boundaries.find(region => regionKey(String(region.properties.KABUPATEN_)) === regionKey(name))} points={filteredPoints} kindOf={dotKind}/></span>
      <span class="atlas-cell__name">{name.replace(/^Kab\.\s+/i, '')}</span>
      {#if done && (filter === null || filter === WORK_DONE)}<span class="atlas-cell__meta is-done">Semua terpasang · {tally.total}</span>
      {:else if filter !== null}<ul class="progress-next progress-next--one" aria-hidden="true">
        <li class:is-done={filter === WORK_DONE}><span class="progress-next__badge">{@html workBadgeSvg(filter)}</span><span>{STAGE_COUNT_LABEL[filter]}</span><b>{filteredPoints.length}<small>/{tally.total}</small></b></li>
      </ul>
      {:else}<ul class="progress-next" aria-hidden="true">
        <li class="is-done" class:is-zero={!tally.stages[WORK_DONE]}><span class="progress-next__badge">{@html workBadgeSvg(WORK_DONE)}</span><span>Terpasang</span><b>{tally.stages[WORK_DONE]}<small>/{tally.total}</small></b></li>
        {#each rest as stage (stage)}<li><span class="progress-next__badge">{@html workBadgeSvg(stage)}</span><span>{STAGE_COUNT_LABEL[stage]}</span><b>{tally.stages[stage]}</b></li>{/each}
        {#if groups.waiting.length}<li class="is-wait"><span class="progress-next__badge"><svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.6" fill="#fff" stroke="currentColor" stroke-width="1.4"/><path d="M7 4.2V7l1.9 1.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Menunggu Diperiksa</span><b>{groups.waiting.length}</b></li>{/if}
      </ul>{/if}
    </button>
  {/each}
</div>
{/if}
