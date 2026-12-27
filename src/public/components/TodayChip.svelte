<script lang="ts">
  import { tick } from 'svelte';
  import type { SurveyState } from '../state/survey.svelte';
  import type { SurveyPoint } from '../../shared/survey/types';
  import { BUILD_STAGES, FINISHING, STAGE_COUNT_LABEL, TODAY_ARROW, workBadgeSvg, type TodayUnit } from '../../shared/survey/progress';
  // "Hari ini" under the province total: how many steps were recorded today and, on tap, each of them, newest first.
  // A unit dug and poured on one day takes two rows, so the rows are keyed by unit and time, not unit alone.
  // A row opens its unit on the map, as a list row does. Sidebar renders this only when the feed names any.
  // Repairs of flagged stages come under their own title and never in the chip's count: they move no unit forward
  // until Admin Survey verifies them. On a day with nothing else the chip counts them, or nothing would open the list.
  // `state` is renamed here: a prop called state would shadow the $state rune this component needs.
  let { state: survey, list, repairs = [] }: { state: SurveyState; list: readonly TodayUnit<SurveyPoint>[]; repairs?: readonly TodayUnit<SurveyPoint>[] } = $props();
  let button = $state<HTMLButtonElement>(), panel = $state<HTMLDivElement>();
  let open = $state(false);
  // The Popover API (top layer, light dismiss, Esc) where the phone has it. Older phones get the same panel toggled
  // by hand, without the attribute: there an unknown `popover` would leave the list showing for good.
  const native = typeof HTMLElement !== 'undefined' && Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');
  const day = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const count = $derived(list.length ? `${list.length} hari ini` : `${repairs.length} perbaikan`);
  const icon = $derived(list.length ? TODAY_ARROW : workBadgeSvg(FINISHING));
  const WIDTH = 340, GUTTER = 12;
  // Under the chip, right edges lined up, kept inside the window. Placed before it shows (beforetoggle), so it never
  // flashes at the corner; the width is the CSS one, since a closed popover has none to measure. Where the room
  // below is short of the CSS height (a phone held sideways) and more is above, it opens upward, anchored by its
  // bottom edge so its own height needs no measuring; either way it is capped to the room it has. Placed again
  // on resize while open.
  function place() {
    if (!button || !panel) return;
    const rect = button.getBoundingClientRect(), width = Math.min(WIDTH, innerWidth - GUTTER * 2);
    const below = innerHeight - rect.bottom - 8 - GUTTER, above = rect.top - 8 - GUTTER, tall = Math.min(420, innerHeight * 0.7);
    const up = below < tall && above > below;
    panel.style.top = up ? 'auto' : `${Math.round(rect.bottom + 8)}px`;
    panel.style.bottom = up ? `${Math.round(innerHeight - rect.top + 8)}px` : 'auto';
    panel.style.maxHeight = `${Math.round(Math.min(tall, up ? above : below))}px`;
    panel.style.left = `${Math.round(Math.max(GUTTER, Math.min(rect.right - width, innerWidth - width - GUTTER)))}px`;
  }
  const isOpen = () => !!panel && (native ? panel.matches(':popover-open') : open);
  function close() { if (native) panel?.hidePopover(); else open = false; }
  async function toggleByHand() { open = !open; if (open) { await tick(); place(); } }
  function openPoint(nomor: string) {
    close();
    if (!survey.visibleIds.has(nomor) && survey.stageFilter !== null) survey.setStageFilter(null);
    survey.select(nomor, button ?? null);
  }
  $effect(() => {
    if (native || !open) return;
    const outside = (event: PointerEvent) => { if (!panel?.contains(event.target as Node) && !button?.contains(event.target as Node)) open = false; };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { open = false; button?.focus(); } };
    document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape); };
  });
</script>
<svelte:window onresize={() => { if (isOpen()) place(); }}/>
{#if native}
  <button class="today-chip" type="button" bind:this={button} popovertarget="today-pop" aria-label={`${count}, lihat daftar hari ini`}>{@html icon}{count}</button>
{:else}
  <button class="today-chip" type="button" bind:this={button} aria-expanded={open} aria-controls="today-pop" aria-label={`${count}, lihat daftar hari ini`} onclick={toggleByHand}>{@html icon}{count}</button>
{/if}
<div class="today-pop" id="today-pop" bind:this={panel} {...(native ? { popover: 'auto' } : { hidden: !open })} onbeforetoggle={(event: ToggleEvent) => { if (event.newState === 'open') place(); }}>
  {#if list.length}
    <p class="today-pop__title">Progres hari ini</p>
    <p class="today-pop__day">{day} · WIB</p>
    {@render rows(list, false)}
  {/if}
  {#if repairs.length}
    <p class="today-pop__title">Perbaikan hari ini</p>
    {#if !list.length}<p class="today-pop__day">{day} · WIB</p>{/if}
    {@render rows(repairs, true)}
  {/if}
</div>
{#snippet rows(items: readonly TodayUnit<SurveyPoint>[], repair: boolean)}
  <ul class="today-pop__list">
    {#each items as item (`${item.unit.nomor}|${item.step}|${item.at}`)}
      <li><button class="today-row" type="button" onclick={() => openPoint(item.unit.nomor)}>
        <time>{clock.format(item.at)}</time>
        <span class="today-row__badge" aria-hidden="true">{@html workBadgeSvg(repair ? FINISHING : item.step)}</span>
        <span class="today-row__text"><b>{repair ? `Perbaikan ${BUILD_STAGES[item.step - 1]}` : STAGE_COUNT_LABEL[item.step]} · Titik {item.unit.display.code} {item.unit.display.desa || item.unit.display.primary}</b><small>{item.unit.kabupaten} · Kec. {item.unit.display.kecamatan}</small></span>
      </button></li>
    {/each}
  </ul>
{/snippet}
