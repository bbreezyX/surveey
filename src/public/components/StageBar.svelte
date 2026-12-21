<script lang="ts">
  import { HELD, REPAIR, type StageTally } from '../../shared/survey/progress';
  // One segment per stage, sized by its units: terpasang first in green, then the stages under way in
  // deepening blue, then not started in grey. Decorative; the legend or label beside it carries the numbers.
  let { tally }: { tally: StageTally } = $props();
</script>
<span class="stage-bar" aria-hidden="true">{#each [4, 3, 2, 1, 0, REPAIR, HELD] as stage (stage)}{#if tally.stages[stage]}<i class={`stage-bar__s${stage}`} style:flex-grow={tally.stages[stage]}></i>{/if}{/each}</span>
