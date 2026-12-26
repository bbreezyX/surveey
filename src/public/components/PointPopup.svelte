<script lang="ts">
  import { FINISHING_ICON, REPAIR_ICON } from '../../shared/survey/repair';
  import type { SurveyPoint, SurveyDataset } from '../../shared/survey/types';
  import { legacyPhotoUrl } from '../../shared/survey/media';
  import { googleMapsUrl } from '../../shared/survey/coordinates';
  import { finishingReportUrl, progressReportUrl } from '../../shared/survey/report';
  import { recognized, BUILD_STAGES, PENDING_CLOCK_SVG, lampAwaitsNight, openPendingStages, pendingSummary, stageDone, stageSummary, type ReportReceipt } from '../../shared/survey/progress';
  import { STATUS_LABEL } from '../../shared/survey/status';
  import { regionKey } from '../data/regions';
  import Shape from './Shape.svelte';
  import Icon from './Icon.svelte';
  // stage is null until esdm.cloud has answered, so a slow or failed fetch shows nothing rather than "Belum Dimulai".
  // pending: open stages reported on esdm.cloud/lapangan awaiting review, so crews see reports already in flight.
  // reported: the stage a crew just sent from esdm.cloud/lapangan, set only once the feed holds that report.
  // points: the state's points, not dataset.points, so the inset's dots drop a verification mark the pins dropped.
  let { point, points, dataset, progressFailed = false, stage = null, pending = null, reported = null }: { progressFailed?: boolean; point: SurveyPoint; points: readonly SurveyPoint[]; dataset: SurveyDataset; stage?: number | null; pending?: readonly number[] | null; reported?: { stage: number; receipt: ReportReceipt } | null } = $props();
  const finishing = $derived(point.finishingReported);
  const findings = $derived(point.findings ?? []);
  const countedStage = $derived(stage === null ? 0 : recognized(stage, findings, !!point.repair));
  const first = $derived(Math.min(...findings));
  const names = new Intl.ListFormat('id', { type: 'conjunction' });
  const affected = $derived(names.format(BUILD_STAGES.filter((_, i) => findings.includes(i + 1))));
  const blocked = $derived(names.format(BUILD_STAGES.filter((_, i) => i + 1 > first && !findings.includes(i + 1))));
  const installed = $derived(stage !== null && stageDone(stage));
  // Under a Temuan the flagged stages were accepted once, so new photos of them wait from the counted stage on.
  const openPending = $derived(stage !== null ? openPendingStages(findings.length ? countedStage : stage, pending) : []);
  const openIssue = $derived(!!point.repair || findings.length > 0);
  const photo = $derived(legacyPhotoUrl(point.photo));
  const kind = $derived(point.belum ? 'belum' : point.duplikat ? 'duplikat' : point.cadangan ? 'cadangan' : null);
  const sharedCoordinateCount = $derived(points.filter(p => p.latNum.toFixed(6) === point.latNum.toFixed(6) && p.lonNum.toFixed(6) === point.lonNum.toFixed(6)).length);
  const note = $derived(point.catatan && (point.belum || point.duplikat) ? point.catatan : point.belum ? 'Pin perkiraan. Lokasi pasti ditentukan di lapangan bersama RT.' : point.duplikat ? sharedCoordinateCount > 1 ? `${sharedCoordinateCount} unit di satu koordinat. Konfirmasi posisi tiap tiang ke RT/desa setempat.` : 'Konfirmasi posisi tiang ke RT/desa setempat.' : point.cadangan ? 'Di luar jatah. Dipasang hanya jika ada titik lain yang batal.' : '');
  const region = $derived(dataset.boundaries.find(region => regionKey(String(region.properties.KABUPATEN_)) === regionKey(point.kabupaten)));
</script>
<div class="feature-popup" class:is-cadangan={point.cadangan} class:is-duplikat={point.duplikat} class:is-belum={point.belum}>
  {#if photo}
    <a class="feature-popup__media" href={photo} target="_blank" rel="noopener" aria-label={`Buka foto lokasi ${point.nomor} di tab baru`}>
      <img src={photo} alt={`Foto lokasi ${point.nomor}`} decoding="async"/>
      <span class="feature-popup__media-badge"><Icon name="external" size={16}/><span>Lihat Foto</span></span>
      <span class="popup-inset"><Shape {region} points={points.filter(p => p.kabupaten === point.kabupaten)} width={70} height={52} selected={point.nomor} inset/></span>
    </a>
  {/if}
  {#if kind}<div class={`feature-popup__note feature-popup__note--${kind}`} role="note"><span class="feature-popup__note-mark" aria-hidden="true">{kind === 'belum' ? '?' : kind === 'duplikat' ? '!' : ''}</span><p><strong class="feature-popup__note-title">{STATUS_LABEL[kind].legend}</strong> {note}</p></div>{/if}
  <div class="feature-popup__body">
    {#if reported}
      <!-- Back from reporting: the ring and tick draw once, as on esdm.cloud's own "Laporan Terkirim" screen. It leads
           the card: lower down, short phones (320x568) hid it under the pinned action row until the card was scrolled. -->
      <p class="feature-popup__reported" role="status">
        <svg class="feature-popup__reported-mark" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle class="feature-popup__reported-disc" cx="14" cy="14" r="12"/><circle class="feature-popup__reported-ring" cx="14" cy="14" r="12" pathLength="1"/><path class="feature-popup__reported-tick" d="M8.8 14.4 12.4 17.9 19.4 10.6" pathLength="1"/></svg>
        <span class="feature-popup__reported-text"><strong>Laporan {BUILD_STAGES[reported.stage - 1]} Terkirim</strong><span>{reported.receipt === 'accepted' ? 'Sudah Diterima' : 'Menunggu Diperiksa'}</span></span>
      </p>
    {/if}
    <!-- Code and region read as one line; the coordinate moves out of the meta list into a compact badge that wraps under them when the region name is long. -->
    <p class="feature-popup__eyebrow"><span class="feature-popup__id">Titik {point.display.code} · {point.kabupaten}</span><span class="feature-popup__coord" title={point.belum ? 'Koordinat Perkiraan' : 'Koordinat'}>{#if point.belum}<span aria-hidden="true">≈ </span><span class="visually-hidden">Koordinat Perkiraan </span>{:else}<span class="visually-hidden">Koordinat </span>{/if}{point.koordinat}</span></p>
    <h3 class="feature-popup__title">{point.display.primary}</h3>
    {#if finishing}
      <p class="reported-repair">{@html FINISHING_ICON}Perbaikan Dilaporkan</p>
    {/if}
    <dl class="feature-popup__meta">
      {#each [{ label: 'Alamat', value: point.alamat }, { label: 'Dokumentasi', value: point.tanggal }, { label: 'Keterangan', value: point.display.showsKeterangan ? '' : point.keterangan }] as row (row.label)}
        {#if row.value}<div class="feature-popup__meta-row"><div class="meta-icon" aria-hidden="true"><Icon name={row.label === 'Alamat' ? 'location' : row.label.startsWith('Koordinat') ? 'coordinate' : row.label === 'Dokumentasi' ? 'calendar' : 'info'} size={16}/></div><div><dt>{row.label}</dt><dd>{row.value}</dd></div></div>{/if}
      {/each}
    </dl>
    {#if point.repair}
      <div class="repair-box">{@html REPAIR_ICON}<div><b>Perlu Perbaikan</b><span>{point.repair} · Lampu ditahan</span></div></div>
    {/if}
    {#if findings.length}
      <section class="finding">
        <h4><span aria-hidden="true">!</span>{affected} perlu diperbaiki</h4>
        {#if blocked}<p>{blocked} ikut ditahan sampai perbaikan diverifikasi.</p>{/if}
        <!-- The same way to the point's reports on esdm.cloud as the plain progress block below: a Temuan is when a reader most wants the evidence. -->
        <a class="feature-popup__progress" href={progressReportUrl(point.nomor)} target="_blank" rel="noopener" title="Buka riwayat tahap titik ini di esdm.cloud">
        <div class="numbers">{#if stage !== null}Progres fisik <b>{stage}/4</b><span></span>Progres <b>{countedStage}/4</b>{:else}{progressFailed ? 'Progres fisik belum tersedia.' : 'Memuat progres fisik…'}{/if}<span class="feature-popup__progress-go" aria-hidden="true"></span></div>
        <ol>
          {#each BUILD_STAGES as name, i}
            {@const flagged = findings.includes(i + 1)}
            {@const counted = i + 1 < first && stage !== null && stage > i}
            <li class:flagged class:counted>
              <strong>{name}</strong>
              {flagged ? 'Perbaiki' : counted ? 'Dihitung' : i + 1 > first ? 'Ditahan' : stage === null ? '—' : 'Belum'}
            </li>
          {/each}
        </ol>
        </a>
        {#if openPending.length}<p class="feature-popup__pending">{@html PENDING_CLOCK_SVG}{pendingSummary(openPending)}</p>{/if}
      </section>
    {:else if stage !== null}
      <!-- The whole block opens the point on esdm.cloud/lapangan, which lists its stages and every report
           behind them, so a reader who wonders "since when?" reaches the evidence in one tap. -->
      <a class="feature-popup__progress" class:is-started={stage > 0} class:is-complete={installed && !point.repair} href={progressReportUrl(point.nomor)} target="_blank" rel="noopener" title="Buka riwayat tahap titik ini di esdm.cloud">
        <p class="feature-popup__progress-head"><span>Progres Pembangunan</span><strong>{point.repair ? 'Perbaikan' : stageSummary(stage)}<span class="feature-popup__progress-count" aria-hidden="true">{Math.min(countedStage, BUILD_STAGES.length)}/{BUILD_STAGES.length}</span><span class="feature-popup__progress-go" aria-hidden="true"></span></strong></p>
        <!-- One bar segment per stage with its name beneath: the fill reads at a glance, the label says which step it is. -->
        <ol class="feature-popup__stages">
          {#each BUILD_STAGES as name, index (name)}
            {@const waiting = openPending.includes(index + 1)}
            <li class:is-done={index < countedStage} class:is-pending={waiting} class:is-next={index === stage && !waiting} class:is-partial={index === stage && lampAwaitsNight(stage) && !waiting}>{name}<span class="visually-hidden">{index < countedStage ? ' selesai' : point.repair && index === 3 ? ' ditahan' : waiting ? ' menunggu diperiksa' : index === stage && lampAwaitsNight(stage) ? ' terpasang, menunggu foto malam' : ' belum'}</span></li>
          {/each}
        </ol>
        {#if openPending.length}<p class="feature-popup__pending">{@html PENDING_CLOCK_SVG}<span>{pendingSummary(openPending)}</span></p>{/if}
      </a>
    {/if}
    <div class="feature-popup__rule"></div>
  </div>
  <!-- Wait for progress before offering a report. Submitted repair evidence leaves only directions,
       unless admin still has a Temuan or Perlu Perbaikan open: then the crew can send evidence again. -->
  <div class="feature-popup__actions">
    {#if !point.belum}<a class="feature-popup__route" href={googleMapsUrl(point)} target="_blank" rel="noopener noreferrer" title="Buka titik ini di Google Maps; rute bisa dimulai dari sana"><span class="feature-popup__route-icon"><Icon name="route" size={18}/></span><span class="feature-popup__route-text"><strong>Google Maps</strong></span><span class="feature-popup__route-ext"><Icon name="external" size={12}/></span></a>{/if}
    {#if installed && (!finishing || openIssue)}
      <a class="feature-popup__report feature-popup__repair" href={finishingReportUrl(point.nomor)} title="Kirim foto hasil finishing" aria-label={`${finishing ? 'Lapor Lagi' : 'Tindak Lanjut'} titik ${point.display.code}`}>
        <Icon name="camera" size={16}/><span>{finishing ? 'Lapor Lagi' : 'Tindak Lanjut'}</span>
      </a>
    {:else if (!finishing || openIssue) && !installed && (stage !== null || progressFailed)}
      <a class="feature-popup__report" href={progressReportUrl(point.nomor)} title="Lapor progres galian, cor, tiang, atau lampu untuk titik ini" aria-label="Lapor progres titik ini"><Icon name="camera" size={16}/><span>Lapor</span></a>
    {/if}
  </div>
</div>

<style>
.reported-repair {
  display: flex; align-items: center; gap: 5px; width: fit-content;
  margin: 8px 0 0; padding: 4px 10px 4px 5px; border-radius: 999px;
  background: #e2f2ff; color: #07528a; font-size: 13px; font-weight: 700;
}
.reported-repair :global(svg) { width: 20px; height: 20px; }

.finding { margin-top: 14px; font-size: 13px; line-height: 1.45; color:#314559; }
.finding h4 { display:flex; align-items:center; gap:7px; color:#ad2328; font-size:16px; line-height:1.3; font-weight:750; margin:0 0 10px; }
.finding h4 span { border-radius:50%; background:#c12529; text-align:center; color:white; flex:none; width:18px; line-height:18px; font-size:14px; }
.finding p { margin:-5px 0 11px; }
.numbers { display:flex; gap:6px; align-items:center; font-size:14px; }
.numbers span { flex:1; }
.numbers .feature-popup__progress-go { flex:none; }
/* The findings line above already sets the block apart, so it needs no rule or gap of its own. */
.finding .feature-popup__progress { margin-top:0; padding-top:0; border-top:0; }
.finding ol { display:grid; grid-template-columns: repeat(4,1fr); gap:4px; margin:8px 0 0; padding:0; list-style:none; }
.finding li { color:#596572; text-align:center; font-size:11px; }
.finding li::before { content:''; display:block; height:5px; background:currentColor; border-radius:8px; margin-bottom:5px; }
.finding strong { color:#26384c; font-size:12px; display:block; }
.finding li.counted { color:#157342; }
.finding li.flagged { color:#aa2226; }
</style>
