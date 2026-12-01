<script lang="ts">
  import type { SurveyState } from "../state/survey.svelte";
  import type { RegionFeature } from "../../shared/survey/types";
  import { thumbnail, thumbnailDotPaths } from "../map/shapes";
  import { lambang, lambangSrcset } from "../assets/lambang";
  // The panel's left column on desktop (mockups/tahun, B): the lambang on top, then one tab per programme
  // year, newest first, each with the province drawn small and that year's units dotted in. A year announced
  // before its units are published keeps only a dashed outline. Pressed-state buttons, as the Sebaran/Progres
  // switch is: picking a year swaps the panel and the map in place rather than going to another page.
  // Without state (the loading panel) the column holds only the lambang, so the panel keeps its shape.
  let {
    state = null,
    onpick = () => {},
  }: { state?: SurveyState | null; onpick?: (year: number) => void } = $props();
  const W = 46,
    H = 34;
  // parseRegions validated the province outline as a region polygon when the data loaded.
  const province = $derived(
    state?.dataset.dissolved.features[0] as RegionFeature | undefined,
  );
  const tabs = $derived(
    (state?.years ?? []).map((entry) => {
      const shape = thumbnail(
        province,
        entry.count
          ? state!.dataset.points.filter((point) => point.tahun === entry.year)
          : [],
        W,
        H,
      );
      return {
        ...entry,
        path: shape.path,
        dots: thumbnailDotPaths(shape.dots, 1.1)
          .map((group) => group.path)
          .join(""),
      };
    }),
  );
</script>

<div
  class="year-rail"
  role={state ? "group" : undefined}
  aria-label={state ? "Pilih tahun sebaran" : undefined}
>
  <img
    class="year-rail__mark"
    src={lambang}
    srcset={lambangSrcset}
    sizes="36px"
    alt="Lambang Provinsi Jambi"
    width="36"
    height="37"
    decoding="async"
  />
  {#each tabs as tab (tab.year)}
    <button
      class="year-tab"
      class:is-empty={!tab.count}
      type="button"
      aria-pressed={state?.year === tab.year}
      onclick={() => onpick(tab.year)}
    >
      <svg
        class="year-tab__map"
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden="true"
        focusable="false"
        ><path
          class="year-tab__shape"
          fill-rule="evenodd"
          d={tab.path}
        />{#if tab.dots}<path class="year-tab__dots" d={tab.dots} />{/if}</svg
      >
      <span class="year-tab__year">{tab.year}</span>
      <span class="year-tab__meta">{tab.count ? `${tab.count} Titik` : ""}</span
      >{#if !tab.count}<span class="visually-hidden">, belum ada titik</span>{/if}
    </button>
  {/each}
  <!-- The white tab that slides to the chosen year (sidebar.css). After the tabs, so it is anchored to one
       that is already laid out; drawn beneath them. -->
  {#if state}<span class="year-rail__thumb" aria-hidden="true"></span>{/if}
</div>
