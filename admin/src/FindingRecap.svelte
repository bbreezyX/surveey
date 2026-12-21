<script lang="ts">
  import { progressShare } from '../../src/shared/survey/progress';
  import { REPAIR_ICON } from '../../src/shared/survey/repair';
  import type { Repairs } from './findings';
  import { recap, type Unit, type Findings } from './findings';
  import type { SurveyProgress } from '../../src/shared/survey/progress';

  let { repairs, repairMode, repairKind, resolving, selected, units, progress, findings, ready, area }: {
    repairs: Repairs; repairMode: boolean; repairKind: string; resolving: boolean; selected: { id: string }[]; units: Unit[]; progress: SurveyProgress; findings: Findings; ready: boolean; area: string
  } = $props();
  let summary = $derived(recap(units, progress, findings, repairs));
  let installed = $derived(summary.rows[3]);
  const pending = $derived(new Set(selected.map(item => item.id)));
  const repairCount = $derived(units.filter(unit => pending.has(unit.id) ? !resolving : !!repairs[unit.id]).length);
  const share = (count: number, total: number) => total ? (100 * count / total).toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + '%' : '—';
</script>

<section class="recap">
  <h3>Rekap progres</h3>
  <p>{area} · {summary.total} titik resmi</p>
  {#if ready}
    <div class="metric">Progres Tahapan Pekerjaan <strong>{progressShare(summary.counted, summary.total)}%</strong></div>
    <div class="completed">Titik Selesai <b>{installed.accepted}/{summary.total} · {share(installed.accepted, summary.total)}</b></div>
    <div class="track" aria-hidden="true">
      <span style:width={100 * installed.accepted / (summary.total || 1) + '%'}></span>
      <span style:width={100 * installed.held / (summary.total || 1) + '%'}></span>
    </div>
    <p>{installed.physical} terpasang fisik ({share(installed.physical, summary.total)}) · {installed.held} ditahan</p>
    <table>
      <caption>Jumlah titik per tahap</caption>
      <thead><tr><th scope="col">Tahap</th><th scope="col">Fisik</th><th scope="col">Ditahan</th><th scope="col">Progres</th></tr></thead>
      <tbody>{#each summary.rows as row}
        <tr><th scope="row">{row.name}</th><td>{row.physical}</td><td class:held={row.held > 0}>{row.held}</td><td><b>{row.accepted}</b></td></tr>
      {/each}</tbody>
    </table>
  {:else}<p>Progres fisik belum tersedia. Muat ulang untuk mencoba lagi.</p>{/if}
  {#if repairMode}
    <div class="repair">{@html REPAIR_ICON}<div><b>Perlu Perbaikan</b>
      <small>{selected.length ? 'Setelah disimpan' : 'Aktif'}{repairKind ? ' · ' + repairKind : ''}</small></div>
      <strong>{repairCount}</strong>
    </div>
    <p>Perbaikan aktif menahan tahap Lampu saja. Setelah selesai, progres mengikuti data fisik dan temuan aktif.</p>
  {:else}
  <p class="note"><b>{summary.flagged} titik dengan temuan aktif.</b> Setiap titik dihitung sekali meski ada beberapa tahap bermasalah.</p>
  <p>Rekap mengikuti pilihan kabupaten dan temuan yang sudah disimpan. Perbaikan aktif hanya menahan tahap Lampu.</p>
  {/if}
</section>
<style>
  .repair {display:flex;align-items:center;gap:8px;margin:18px 0;padding:12px;border:1px solid #f6c58c;border-radius:12px;background:#fff6e9;color:#943e08}
  .repair small {display:block;margin-top:3px}
  .repair strong {margin-left:auto;font-size:19px;color:inherit}

  .recap { padding: 18px; font-size: 14px; line-height: 1.5; color: var(--ink); }
  h3, p { margin: 0 0 5px; }
  p { font-size: 13px; color: #526273; }
  .metric { display:grid; margin-top:18px; font-weight:700; }
  .completed { display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px; margin-top:10px; }
  .completed b { color:#157342; }
  strong { font-size: 32px; letter-spacing: -1px; color: var(--blue); margin-left: 4px; }
  .track { display:flex; height: 9px; border-radius: 9px; overflow: hidden; background: #e7ecf1; margin: 6px 0 9px; }
  .track span { background: var(--blue); }
  .track span + span { background: #d16034; }
  table { margin: 24px 0 16px; width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; text-align:right; }
  caption, th:first-child { text-align: left; }
  caption { font-weight: 700; margin-bottom: 6px; }
  td, th { padding: 9px 0; border-bottom: 1px solid var(--divider); text-align: inherit; }
  thead { color: #526273; font-size: 12px; }
  .held { color: #a33917; font-weight: 700; }
  .note { margin-bottom: 14px; }
</style>
