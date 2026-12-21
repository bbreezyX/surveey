<script lang="ts">
  import { FINISHING, HELD, REPAIR, STAGE_COUNT_LABEL, workBadgeSvg, type StageFilter, type StageTally } from '../../shared/survey/progress';
  // The pin badges with their counts under the stage bar, so a stage is read by its drawing and number,
  // never by the shade of blue alone. today: steps recorded today per stage, shown as "+n" after the count.
  // Stage 3 (Tiang selesai, awaiting night photo for Lampu) only takes a row when any unit sits there (or is
  // actively filtered), keeping the two-column legend balanced when poles and lamps are accepted together.
  // When onselect is supplied, each legend row doubles as a map/list stage filter with zero extra vertical height.
  let { tally, reportedCount = 0, tight = false, today = null, active = null, onselect }: { tally: StageTally; reportedCount?: number; tight?: boolean; today?: readonly number[] | null; active?: StageFilter | null; onselect?: (stage: StageFilter) => void } = $props();
  const visibleSteps = $derived(([4, 3, 2, 1, 0, HELD, REPAIR] as const).filter(stage => (stage !== 3 && stage !== HELD) || tally.stages[stage] > 0 || active === stage));
</script>
<ul class="stage-legend" class:stage-legend--tight={tight} class:is-interactive={!!onselect} class:has-active={active !== null}>
  {#each visibleSteps as stage (stage)}
    {@const pressed = active === stage}
    {@const count = tally.stages[stage]}
    {@const empty = count === 0 && !pressed}
    <li class:repair-filter={stage === REPAIR}>
      {#if onselect}
        <button class="stage-legend__btn" type="button" aria-pressed={pressed} disabled={empty} title={pressed ? `Tampilkan semua tahap` : `Saring peta: ${STAGE_COUNT_LABEL[stage]}`} onclick={() => onselect(stage)}>
          <span class="stage-legend__badge" aria-hidden="true">{@html workBadgeSvg(stage)}</span><span class="stage-legend__label">{STAGE_COUNT_LABEL[stage]}</span><span class="stage-legend__num"><b>{count}</b>{#if today?.[stage]}<em class="stage-legend__today">+{today[stage]}<span class="visually-hidden">{' '}hari ini</span></em>{/if}</span>
        </button>
      {:else}
        <span class="stage-legend__badge" aria-hidden="true">{@html workBadgeSvg(stage)}</span><span class="stage-legend__label">{STAGE_COUNT_LABEL[stage]}</span><span class="stage-legend__num"><b>{count}</b>{#if today?.[stage]}<em class="stage-legend__today">+{today[stage]}<span class="visually-hidden">{' '}hari ini</span></em>{/if}</span>
      {/if}
    </li>
  {/each}
  {#if onselect && (reportedCount || active === FINISHING)}
    <li class="reported-filter">
      <button class="stage-legend__btn" type="button" aria-pressed={active === FINISHING} onclick={() => onselect(FINISHING)}>
        <span class="stage-legend__badge" aria-hidden="true">{@html workBadgeSvg(FINISHING)}</span>
        <span class="stage-legend__label">{STAGE_COUNT_LABEL[FINISHING]}</span>
        <span class="stage-legend__num"><b>{reportedCount}</b></span>
      </button>
    </li>
  {/if}
</ul>
<style>
  .reported-filter { grid-column: 1 / -1; border-top: 1px solid var(--atlas-edge); margin-top: 3px; padding-top: 5px; }
  .reported-filter .stage-legend__btn { min-block-size: 36px; color: #07528a; font-weight: 650; }
  .reported-filter .stage-legend__btn[aria-pressed="true"] { background: #075b9e; border-color: #075b9e; color: white; }
  .reported-filter .stage-legend__btn b { color: inherit; }
</style>
