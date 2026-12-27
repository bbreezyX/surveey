<script lang="ts">
  import { REPAIR_KINDS, REPAIR_ICON } from '../../src/shared/survey/repair';
  import type { Repairs } from './findings';
  import type { PointRow } from './api';
  import { BUILD_STAGES, type SurveyProgress } from '../../src/shared/survey/progress';
  import type { BatchArchiveItem } from './batch-archive';
  import { FINDING_LIMIT, flaggedStages, recognized, remainingStages, type Findings } from './findings';

  let { repairMode, repairs, repairKind = $bindable(), items, points, findings, busy, error, resolve, progress, ready, limitHit, onClose, onList, onSwitch, onRemove, onSubmit }: {
    repairMode: boolean; repairs: Repairs; repairKind: string; items: BatchArchiveItem[]; points: PointRow[]; findings: Findings; busy: boolean; error: string; resolve: boolean;
    progress: SurveyProgress; ready: boolean; limitHit: boolean;
    onClose: () => void; onList: () => void; onSwitch: () => void; onRemove: (id: string) => void;
    onSubmit: (stages: number[], reason: string) => void;
  } = $props();
  let groups = $derived.by(() => {
    const grouped = new Map<string, { stages: string; note: string; numbers: string[] }>();
    for (const point of points) {
      const finding = findings[point.id];
      if (!finding) continue;
      const stages = finding.stages.map(s => BUILD_STAGES[s - 1]).join(' + ');
      const key = stages + '|' + finding.reason;
      const group = grouped.get(key) ?? { stages, note: finding.reason, numbers: [] };
      group.numbers.push(point.state.nomor);
      grouped.set(key, group);
    }
    return Array.from(grouped.values());
  });
  let stages = $state<number[]>([]);
  let reason = $state('');
  let first = $derived(Math.min(...stages));
  let count = $derived(Object.keys(repairMode ? repairs : findings).length);
  let flagged = $derived(resolve && !repairMode ? flaggedStages(items.map(item => item.id), findings) : []);
  // Adding a point can take a ticked stage off the list; it must not be sent unseen.
  let chosen = $derived(resolve ? flagged.filter(s => stages.includes(s)) : stages);
  let noteRequired = $derived(!repairMode || resolve || repairKind === 'Lainnya');
</script>

<div class="edit-head">
  <div class="edit-title"><h2>{#if repairMode}<span class="repair-title">{@html REPAIR_ICON} Perlu Perbaikan</span>{:else}Temuan pekerjaan{/if}</h2><p class="edit-id">{repairMode ? 'Hanya tahap Lampu yang ditahan' : `Khusus Admin Survey · Maksimal ${FINDING_LIMIT} titik sekali simpan`}</p></div>
  <button type="button" class="btn-ghost" disabled={busy} onclick={onClose}>Tutup</button>
</div>
{#if error}<p class="notice-error edit-notice" role="alert">{error}</p>{/if}
<form class="edit-form" onsubmit={e => { e.preventDefault(); onSubmit(chosen, reason.trim()); }}>
  <div class="edit-scroll">
    <div class="modes">
      <button type="button" aria-pressed={!resolve} disabled={busy || items.length > 0} onclick={() => resolve && onSwitch()}>{repairMode ? 'Tandai kerusakan' : 'Tandai temuan'}</button>
      <button type="button" aria-pressed={resolve} disabled={busy || items.length > 0} onclick={() => !resolve && onSwitch()}>{repairMode ? 'Perbaikan' : 'Temuan'} aktif ({count})</button>
    </div>
    {#if repairMode && !resolve && items.length}
      <fieldset disabled={busy}>
        <legend>Jenis kerusakan</legend>
        <div class="choices repair-choices">
          {#each REPAIR_KINDS as kind}
            <label><input type="radio" name="kind" value={kind} bind:group={repairKind}/>{kind}</label>
          {/each}
        </div>
      </fieldset>
    {:else if repairMode}
      <p class="hint">{resolve ? 'Pilih titik yang sudah diperbaiki dan tulis hasil pemeriksaan.' : 'Pilih titik terpasang dari daftar. Titik yang ditahan atau sudah ditandai tidak disertakan.'}</p>
    {:else if !resolve && items.length}
      <fieldset disabled={busy}>
        <legend>Tahap yang tidak sesuai</legend>
        <div class="choices">
          {#each BUILD_STAGES as name, i}
            <label><input type="checkbox" value={i+1} bind:group={stages}/>{name}</label>
          {/each}
        </div>
        <div class="steps" aria-live="polite">
          {#each BUILD_STAGES as name, i}
            <div class:blocked={i+1 >= first}><b>{name}</b>{stages.includes(i+1) ? 'Temuan' : i+1 > first ? 'Ikut ditahan' : 'Tetap'}</div>
          {/each}
        </div>
      </fieldset>
    {:else if resolve && items.length}
      <fieldset disabled={busy}>
        <legend>Tahap yang sudah diperbaiki</legend>
        {#if flagged.length}<div class="choices">
          {#each flagged as stage (stage)}
            <label><input type="checkbox" value={stage} bind:group={stages}/>{BUILD_STAGES[stage - 1]}</label>
          {/each}
        </div>{:else}<p class="hint">Titik yang dipilih tidak punya tahap temuan yang sama. Verifikasi titik tersebut secara terpisah.</p>{/if}
      </fieldset>
    {:else if resolve}
      <p class="hint">Pilih titik yang perbaikannya sudah diperiksa, lalu pilih tahapnya. Tahap lain tetap ditahan.</p>
    {/if}
    {#if items.length}
      <label class="field">{resolve ? 'Catatan verifikasi' : repairMode ? 'Catatan internal' : 'Catatan temuan'}{noteRequired ? ' *' : ' (opsional)'}
        <textarea bind:value={reason} rows="2" maxlength="1500" required={noteRequired} disabled={busy} placeholder={resolve ? 'Tuliskan hasil pemeriksaan ulang' : repairMode ? 'Catatan untuk admin, tidak tampil di peta' : 'Jelaskan ketidaksesuaian di lapangan'}></textarea>
      </label>
    {/if}
    <div class="selection"><b>{items.length} titik dipilih</b><button type="button" class="text-action pick" onclick={onList}>Pilih titik</button></div>
    {#if limitHit}<p role="alert">Batas {FINDING_LIMIT} titik tercapai. Periksa pilihan sebelum menyimpan.</p>{/if}
    {#each items as item (item.id)}
      {@const physical = progress.get(item.nomor) ?? 0}
      {@const accepted = recognized(physical, repairMode || resolve ? remainingStages(findings[item.id], chosen) : stages, repairMode ? !resolve : !!repairs[item.id])}
      <div class="chosen">
        <div><b>{item.nomor}</b>
          {#if repairMode}
            {#if resolve}<p>{repairs[item.id]?.kind}{repairs[item.id]?.note ? ' · ' + repairs[item.id].note : ''}</p>{/if}
            {#if ready}<small>Fisik {physical}/4 · Progres setelah disimpan {accepted}/4</small>{/if}
          {:else if resolve}<p>{findings[item.id]?.reason}</p>{/if}
          {#if ready && !repairMode}<small>Fisik {physical}/4 · {resolve ? 'Diakui setelah diverifikasi' : 'Diakui setelah ditandai'} {accepted}/4</small>{/if}
        </div>
        <button type="button" disabled={busy} aria-label={'Lepas ' + item.nomor} onclick={() => onRemove(item.id)}>×</button>
      </div>
    {:else}
      {#if repairMode}
        {#if resolve && !count}<p class="hint">Belum ada perbaikan aktif.</p>{/if}
      {:else if resolve && groups.length}
        {#each groups as group}
          <details open class="group">
            <summary>{group.stages} · {group.numbers.length} titik di halaman ini</summary>
            <p>{group.note}</p>
            {#each group.numbers as number}<div>{number}</div>{/each}
          </details>
        {/each}
      {:else}
      <p class="hint">{resolve && !count ? 'Belum ada temuan aktif.' : 'Pilih progres fisik dan kabupaten, lalu klik Pilih semua hasil. Hanya titik yang sudah punya progres dan belum memiliki temuan aktif yang ditampilkan.'}</p>
      {/if}
    {/each}
  </div>
  <div class="edit-foot">
    <p>{repairMode ? 'Perbaikan menahan tahap Lampu.' : resolve ? 'Verifikasi tercatat di Audit.' : 'Progres fisik tetap tersimpan.'}</p>
    <div class="edit-foot__actions"><button type="submit" class="btn-primary" class:repair-submit={repairMode} disabled={busy || !items.length || (noteRequired && !reason.trim()) || (repairMode ? !resolve && !repairKind : !chosen.length)}>
      {busy ? 'Mohon tunggu…' : repairMode ? (resolve ? 'Selesaikan perbaikan' : 'Tandai Perlu Perbaikan') : resolve ? 'Verifikasi perbaikan' : 'Tandai temuan'} ({items.length})
    </button></div>
  </div>
</form>
<style>
  .group { margin: 14px 0; font-size: 13px; overflow-wrap: anywhere; }
  .group summary { cursor: pointer; color: #9b3515; font-weight: 700; }
  .group div { padding: 5px 0; color: #526273; }
  .chosen small { display: block; }
  .modes button:disabled { opacity: 1; cursor: default; }
  @media(min-width:1061px) { .pick { display:none; } }
  .modes, .choices, .steps { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 6px; }
  .modes { grid-template-columns: 1fr 1fr; margin: 12px 0; padding: 4px; background: #edf2f6; border-radius: 12px; }
  .modes button, .chosen button { background: transparent; font: inherit; color: #465565; border: none; border-radius: 9px; padding: 8px; cursor:pointer; font-size: 14px; font-weight: 650; }
  .modes [aria-pressed=true] { background: white; color: var(--blue); box-shadow: 0 1px 4px #152f4820; }
  .choices label { display:flex; align-items:center; justify-content:center; gap:5px; font-size: 13px; font-weight: 600; border: 1px solid var(--hairline-strong); border-radius: 9px; padding: 10px 0; cursor: pointer; }
  .choices input { accent-color: #aa3819; width: 15px; height:15px; margin:0; }
  .choices label:has(:checked) { background:#fff3ec; border-color:#c55128; color:#992f11; }
  .steps { margin: 14px 0; text-align:center; font-size: 12px; color:#526273; }
  .steps div { padding-top: 6px; border-top: 4px solid #cfdbe4; }
  .steps b { display:block; margin-bottom:3px; }
  .steps .blocked { color:#a03914; border-color:#d16034; }
  .selection, .chosen { display:flex; justify-content:space-between; align-items:center; gap:8px; padding: 10px 0; border-bottom:1px solid var(--divider); font-size:14px; }
  .chosen { font-size:13px; overflow-wrap:anywhere; }
  .chosen button { font-size:20px; }
  .chosen p, .hint, small { margin:5px 0; font-size:13px; color:#526273; line-height:1.5; }
  @media(max-width:450px) { .choices { grid-template-columns: 1fr 1fr; } }
  .choices.repair-choices {grid-template-columns:1fr 1fr; margin-bottom:14px}
  .repair-choices label {justify-content:flex-start;padding-left:10px}
  .repair-choices label:has(:checked) {background:#fff5e6;border-color:#df7818;color:#943e08}
  .repair-choices input {accent-color:#b74a00}
  .repair-title {display:flex;align-items:center;gap:6px}
  .repair-title :global(svg) {width:24px;height:24px}
  .btn-primary.repair-submit {background:#ad4500}
</style>
